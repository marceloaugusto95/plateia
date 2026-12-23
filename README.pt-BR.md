# Plateia

**[Abrir a demonstração](https://plateia-live.vercel.app)** · [Read in English](README.md)

Plateia é uma bilheteria com mapa de assentos ao vivo. Ela enfrenta um problema difícil: centenas de pessoas querem os mesmos assentos no mesmo segundo, e nenhum assento pode ser vendido duas vezes.

![O mapa depois de 300 compradores simulados, ao lado de uma tabela: 5 assentos vendidos em dobro pelo código comum, nenhum por este site.](docs/images/room.pt-BR.png)

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Postgres no Neon, Stripe, Vitest e Playwright. Roda na Vercel, em São Paulo.

## Experimente

1. Abra a demonstração e reserve um assento. Não há cadastro, e nenhum pagamento é real.
2. Em "Abrir em outro aparelho", leia o QR code com o celular. Cada navegador é um comprador diferente, e os dois mapas mudam juntos.
3. Clique em "Simular 300 compradores". O seu assento continua seu, e a tabela compara duas versões da venda.

## O problema

O código comum vende um assento em dois passos: confere se está livre e depois grava a venda. Dois pedidos podem passar pela conferência antes que um deles grave. Nada falha, e o assento fica com dois donos.

O simulador também roda essa versão, com os mesmos compradores, para que o erro apareça como número.

## Como um assento é vendido

```mermaid
sequenceDiagram
    participant Ana
    participant Postgres
    participant Bia
    Ana->>Postgres: trava o assento B6
    Bia->>Postgres: trava o assento B6
    Note over Postgres,Bia: Bia espera dentro do banco
    Postgres-->>Ana: B6 está livre
    Ana->>Postgres: reserva o B6 e confirma
    Postgres-->>Bia: B6 está reservado por outra pessoa
    Bia->>Postgres: desfaz tudo
```

São duas barreiras, ambas no Postgres:

- **A reserva.** Reservar trava as linhas dos assentos pedidos com `select … for update`. Quem disputa o mesmo assento forma fila no banco, e o segundo já o encontra ocupado. Um pedido reserva todos os seus assentos ou nenhum.
- **O ingresso.** A tabela `tickets` tem chave única por sala e assento. Se o código errar um dia, o banco recusa o segundo ingresso.

Toda operação trava primeiro o pedido e depois os assentos, em ordem alfabética, então dois compradores nunca ficam esperando um pelo outro. Nenhum servidor guarda na memória algo que decida uma venda, e por isso o resultado é o mesmo com um servidor ou com muitos.

## Pagamentos

- Voltar para o site não prova nada. O ingresso sai quando o provedor confirma o pagamento, por webhook ou porque o site perguntou.
- O que acontece depois depende só do estado do pedido. A mesma confirmação entregue cinco vezes emite um ingresso por assento.
- Nenhuma chamada ao provedor acontece dentro de uma transação do banco.
- Depois de "Pagar", os assentos ficam reservados por 35 minutos, e a página de pagamento fecha aos 31. Se ainda assim um pagamento chegar depois de um assento ser perdido, o pedido inteiro é devolvido.

O Stripe (só em modo de teste) e uma página de pagamento simulada usam a mesma interface. O site usa a página simulada quando não há chave do Stripe, e é assim que a demonstração pública roda hoje.

## Mapa ao vivo

Um gatilho avisa cada mudança com `pg_notify`, dentro da transação que a faz, e por isso uma mudança desfeita nunca é avisada. Cada servidor mantém uma conexão ouvindo e repassa os avisos às suas telas por Server-Sent Events.

Se nada chegar em 10 segundos, a tela passa a perguntar o estado a cada 5 segundos e informa isso ao visitante.

## Medido em produção

Em 23 de dezembro de 2026, nos planos gratuitos, com a função e o banco em São Paulo:

| O quê                                                      | Resultado                                                                                   |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Do clique em uma tela até a mudança aparecer em outra      | 95 ms na mediana e 141 ms no pior caso, em 30 mudanças                                      |
| 300 compradores, em 8 execuções do simulador               | O código comum vendeu de 10 a 18 assentos em dobro em cada uma. Este site não vendeu nenhum |
| Uma tentativa de compra, com 30 compradores ao mesmo tempo | De 36 a 43 ms na mediana e de 80 a 110 ms no percentil 95, conforme a execução              |

## Decisões

| Escolha                             | Em vez de                      | O preço                                                     |
| ----------------------------------- | ------------------------------ | ----------------------------------------------------------- |
| A regra no Postgres                 | Uma trava no Redis ou uma fila | Em uma corrida enorme, o banco é o limite                   |
| Server-Sent Events                  | WebSockets                     | Só o servidor fala, e o mapa não precisa de mais            |
| SQL escrito à mão                   | Um ORM                         | Mais código, mas cada trava fica à vista                    |
| Uma sala só sua para cada visitante | Um evento para todos           | Estranhos não aparecem no seu mapa, e também não o estragam |
| Salas que duram um dia              | Contas e histórico             | O ingresso é apagado junto com a sala                       |

## Limites conhecidos

- No Postgres, transações que enviam avisos são confirmadas uma de cada vez. Um teatro não sente isso, mas um site que venda milhares de assentos por segundo precisaria de outra forma de avisar.
- A demonstração usa planos gratuitos. A atualização ao vivo funciona até 4 horas por dia, somando todos os visitantes, e depois disso o mapa pergunta a cada 5 segundos. O banco dorme quando não há ninguém, então a primeira visita pode demorar um pouco mais.
- O código do Stripe é testado contra um substituto e ainda não processou um pagamento no próprio Stripe.

## Como rodar

Com Docker, tudo roda no seu computador, sem criar conta em lugar nenhum:

```sh
docker compose up
```

Depois, abra http://localhost:3000.

Para mexer no código, com Node 22.18 ou mais novo e pnpm:

```sh
docker compose up --detach db
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

## Testes

```sh
pnpm test                               # unidade e integração, com Postgres de verdade
pnpm exec playwright install chromium   # só uma vez
pnpm build && pnpm test:e2e             # no navegador
```

Parte do que eles provam:

- 200 pedidos simultâneos pelo mesmo assento, 20 vezes seguidas: exatamente um vence em cada vez.
- Pedidos de 2 a 4 assentos que se sobrepõem: nenhum trava e nenhum fica pela metade.
- A mesma confirmação de pagamento cinco vezes, uma após a outra e todas juntas: um ingresso por assento.
- Um pagamento que chega depois de um dos assentos ser tomado: devolução inteira e nenhum ingresso.
- No navegador: a compra nos dois idiomas e no celular, dois navegadores na mesma sala, o simulador e uma compra só com o teclado, em páginas onde o axe não encontra falhas.

O CI roda todos eles a cada envio à `main` e em cada pull request. Também sobe a versão em Docker e procura segredos em todo o histórico.

## Onde olhar

| Caminho                                                                | O que há                                        |
| ---------------------------------------------------------------------- | ----------------------------------------------- |
| [`db/migrations`](db/migrations)                                       | Tabelas, chaves e o gatilho                     |
| [`lib/orders.ts`](lib/orders.ts), [`lib/checkout.ts`](lib/checkout.ts) | Reserva de assentos e confirmação de pagamentos |
| [`lib/live`](lib/live), [`lib/screen`](lib/screen)                     | Atualização ao vivo, no servidor e no navegador |
| [`lib/simulation`](lib/simulation)                                     | Os 300 compradores                              |
| [`tests`](tests)                                                       | Testes de unidade, de integração e de navegador |
| [`docs/specs`](docs/specs)                                             | O desenho do projeto                            |

Feito por [Marcelo Augusto Fries](https://marceloaugustofries.vercel.app).
