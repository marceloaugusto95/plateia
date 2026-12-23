# Plateia: bilheteria com assentos ao vivo

Data: 2026-12-23
Estado: aguardando aprovação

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

Fora desta versão: login, cadastro de eventos, área do organizador, leitura de ingressos na portaria, cupons, envio de e-mail e aplicativo.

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

 [ Abrir em outro aparelho ]  [ Simular 300 compradores ]  [ Reiniciar sala ]
```

Depois de reservar, o rodapé mostra a contagem regressiva, os botões "Pagar" e "Desistir" e o cartão de teste do Stripe com botão de copiar.

"Abrir em outro aparelho" mostra o link da sala e um QR code. É o jeito mais rápido de ver o mapa mudar em duas telas.

### 3. Pagamento

Página do próprio Stripe, em modo de teste, no idioma escolhido.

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
```

## Regras

### Sala

- Quem entra recebe uma sala própria: uma cópia do evento com 96 assentos, válida por 24 horas.
- São 8 filas de 12, com corredor no meio. Filas A a C custam R$ 180 (Premium) e D a H, R$ 120 (Padrão).
- O link da sala pode ser aberto em outros aparelhos. Cada navegador é um comprador diferente.
- Só quem criou a sala pode reiniciá-la. Reiniciar libera os assentos, invalida os ingressos e cancela pagamentos em aberto.

### Reserva

- Um pedido tem de 1 a 4 assentos, e cada comprador tem no máximo um pedido aberto por sala.
- É tudo ou nada: se um dos assentos acabou de ser tomado, nenhum é reservado, e a tela diz qual foi perdido.
- A reserva dura 10 minutos.
- Ao clicar em "Pagar", ela passa a durar 35 minutos a partir do clique. A página do Stripe vale por no mínimo 30 minutos, e o assento não pode ser liberado enquanto ainda dá para pagar por ele.
- Reserva vencida não depende de limpeza: o próximo comprador simplesmente pode pegar o assento.
- "Desistir" libera os assentos na hora e encerra a página de pagamento no Stripe.

### Pagamento

- O ingresso só é emitido quando o webhook assinado do Stripe confirma o pagamento. Voltar para o site não confirma nada: a tela mostra "confirmando pagamento" até o webhook chegar.
- O mesmo webhook pode chegar várias vezes. Só o primeiro tem efeito.
- Reserva vencida que ninguém tomou ainda vale se o pagamento chegar.
- Se o pagamento chegar para um pedido que perdeu algum assento, o sistema devolve o valor inteiro automaticamente e explica o motivo.
- Aviso de página expirada libera os assentos do pedido.
- Preços em reais nos dois idiomas.
- O e-mail exigido pelo Stripe vai preenchido com um endereço fictício.

### Ao vivo

- Uma mudança de assento aparece em todas as telas abertas da sala em cerca de um segundo.
- Se a conexão cair, a tela reconecta sozinha e recarrega o estado completo.
- Depois de 10 minutos sem interação, a atualização pausa e um botão permite retomar.

### Acessibilidade

- O mapa inteiro funciona pelo teclado.
- Cada estado tem forma e cor diferentes, e cada assento tem descrição para leitor de tela, como "Fila B, assento 3, Premium, R$ 180, livre".
- Alvos de toque com pelo menos 24 por 24 pixels, mesmo em telas de 360 pixels.

## Como funciona por dentro

Base: Next.js 16 (App Router), React 19, TypeScript estrito, Tailwind CSS 4, Postgres no Neon com SQL explícito, Zod, Vitest, Playwright, pnpm e Node 22. Publicação na Vercel.

### O coração: duas barreiras no Postgres

**Na reserva**, uma transação trava os assentos pedidos sempre na mesma ordem, o que evita que dois pedidos fiquem esperando um pelo outro. Ela só continua se todos estiverem livres ou com reserva vencida.

```sql
select id from seats
 where room_id = $1 and id = any($2)
 order by id
   for update;

update seats
   set status = 'held', order_id = $3, held_until = now() + interval '10 minutes'
 where room_id = $1 and id = any($2)
   and (status = 'free' or (status = 'held' and held_until < now()));
-- se atualizou menos linhas que o pedido, desfaz tudo
```

**Na venda**, a tabela de ingressos tem chave única por sala e assento. Mesmo com um erro no código, o banco recusa o segundo ingresso.

### Pagamento

- Nenhuma chamada ao Stripe acontece dentro de uma transação do banco.
- A criação da página de pagamento e a devolução usam chaves de idempotência derivadas do pedido, então repetir a chamada não cobra nem devolve duas vezes.
- Se a devolução falhar, a rota do webhook responde com erro, e o Stripe tenta de novo.
- Estados do pedido: reservado, aguardando pagamento, pago, vencido, cancelado, devolução pendente e devolvido.

Há dois modos de pagamento com a mesma interface:

- **Stripe**, em produção.
- **Simulado**, no computador, no CI e nas publicações de teste. Uma página local com "Pagar" e "Recusar" chama a mesma rota de webhook, com assinatura feita por um segredo de teste.

O aplicativo se recusa a iniciar em produção no modo simulado.

### Atualização ao vivo

- A mudança e o aviso (`pg_notify`) saem na mesma transação. Se ela for desfeita, nenhum aviso é enviado.
- O navegador recebe os avisos por Server-Sent Events. Ao conectar, recebe o estado completo; depois, só as mudanças.
- Cada instância do servidor mantém uma única conexão direta com o banco para ouvir os avisos e os distribui para os visitantes dela. As demais consultas usam o pool.
- A Vercel encerra a função aos 300 segundos, e o navegador reconecta sozinho.
- Se o banco dormir, a conexão que ouve os avisos só é refeita quando um visitante ativo precisar. Sem isso, uma aba esquecida manteria o banco acordado.

## Simulador

- São 300 compradores querendo 1 ou 2 assentos cada, com preferência pelas filas da frente e pelo centro. Eles chegam em 10 ondas de 30 pedidos simultâneos.
- A mesma demanda roda duas vezes:
  1. **Sem proteção:** o código consulta se o assento está livre e depois grava, em uma tabela separada e sem chave única. É o erro comum que o projeto quer evitar.
  2. **Com a regra no banco:** usa, na sala do visitante, o mesmo código de reserva e venda das compras reais. O mapa se enche ao vivo.
- Compradores simulados não passam pelo Stripe, e a tela informa isso.
- Assentos que o visitante já reservou continuam dele. A tela sugere fazer esse teste.
- Os resultados vêm de consultas ao que ficou gravado, não de contadores em memória.
- Uma execução por vez em cada sala, com intervalo mínimo de 30 segundos.

## Dados

| Tabela | Guarda |
|---|---|
| `rooms` | sala, quem criou e quando vence |
| `seats` | assento, preço, estado, pedido e prazo da reserva |
| `orders` | comprador, estado, valor e sessão de pagamento |
| `tickets` | ingresso e código, com chave única por sala e assento |
| `stripe_events` | identificador de cada webhook já tratado |
| `simulation_runs` | resultado medido de cada simulação |
| `naive_tickets` | vendas da simulação sem proteção |

- Valores em centavos, como número inteiro, sempre calculados no servidor.
- Nenhum dado pessoal: o comprador é um identificador aleatório em um cookie assinado, válido por 24 horas.
- Criar uma sala apaga até 20 salas vencidas. Não há tarefa agendada.

## Limites e proteção

- **Vercel gratuita:** 360 GB-hora de memória por mês, ou 180 horas de instância com 2 GB. Com a pausa aos 10 minutos, são cerca de mil visitas por mês no pior caso, em que cada visitante ocupa uma instância sozinho.
- **Neon gratuito:** 100 horas de computação por mês, ou cerca de 400 horas acordado no menor tamanho.
- No máximo 500 salas abertas. Acima disso, a tela pede para tentar mais tarde.
- O firewall da Vercel limita, por IP, a criação de salas e o uso do simulador. O IP não é gravado no banco.
- Segredos só em variáveis de ambiente, com varredura no CI.

## Testes

Com Postgres de verdade, em Docker no computador e como serviço no CI:

- 200 pedidos simultâneos pelo mesmo assento: exatamente um vence, em 20 repetições.
- Pedidos simultâneos de 2 a 4 assentos que se sobrepõem: nenhum travamento e nenhum pedido pela metade.
- Tentativa direta de gravar dois ingressos para o mesmo assento: o banco recusa.
- Reserva vencida: outro comprador consegue pegar.
- Mesmo webhook entregue cinco vezes: um só ingresso.
- Pagamento que chega depois de o assento ser tomado: devolução e nenhum ingresso.
- Assinatura de webhook inválida: recusada.

No navegador, com Playwright e pagamento simulado:

- Compra completa em inglês e em português.
- Dois navegadores na mesma sala veem a mudança um do outro.
- Simulador termina com zero assentos vendidos em dobro na coluna protegida.
- Compra completa usando só o teclado, sem falhas sérias no axe.

O CI roda tipos, lint, formatação, testes, build e varredura de segredos em cada pull request e em cada envio à `main`.

`docker compose up` sobe o aplicativo e o banco no modo simulado.

## Caminhos considerados

| Caminho | Vantagem | Custo |
|---|---|---|
| **Regra no Postgres (escolhido)** | O banco garante o resultado, mesmo com erro no código, e não exige outro serviço. | Em picos enormes, o banco vira o limite. |
| Trava temporária no Redis | Muito rápida e comum em bilheterias grandes. | Mais um serviço, e é preciso tratar a trava que vence no meio do pagamento. |
| Fila de compras | Aguenta picos sem sobrecarregar o banco. | O comprador espera a resposta, e a demo perde o efeito ao vivo. |

A regra no Postgres foi escolhida por ser a mais simples de explicar e de testar.

## Verificar primeiro

1. **Avisos ao vivo no Neon.** Confirmar que um `pg_notify` enviado pelo pool chega à conexão direta. Se não chegar, consultar a cada segundo um número de versão da sala.
2. **Stripe pela Vercel.** Confirmar que o ambiente de teste aceita reais e permite criar o webhook. O autor precisa assumir esse ambiente no mesmo dia, porque o Stripe apaga os que ninguém assume.
3. **Região.** Função e banco em São Paulo. Se o plano gratuito não permitir, ambos em Washington.

## Pronto quando

- O site está no ar e uma compra completa funciona nele, do início ao ingresso.
- O simulador rodou em produção, e os números estão no README com data e método.
- Todos os testes passam no CI.
- O README, em inglês com versão em português, explica o problema, as decisões, os limites conhecidos e como rodar.
- O cartão do projeto está no portfólio, com imagens, nos dois idiomas.

## Decisões

Aprovado na conversa: a ideia da bilheteria, a regra no Postgres, o acesso sem cadastro, os dois idiomas, o Stripe em modo de teste e o Neon como banco.

Escolhas deste desenho, para conferir na aprovação:

- Nome "Plateia" e evento fictício "Noite no Cerrado".
- Uma sala por visitante, em vez de um evento único para todos.
- Comparação lado a lado com a versão sem proteção.
- 96 assentos, até 4 por pedido, reserva de 10 minutos e 35 ao pagar.
- Página de pagamento do próprio Stripe, com preços em reais.
- Atualização por Server-Sent Events com avisos do Postgres.
- Pagamento simulado fora de produção.

Fica com quem constrói: identidade visual, organização das pastas, rotas, ferramenta de migração e textos finais, respeitando as regras acima.
