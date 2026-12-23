# Plateia

**[Open the demo](https://plateia-live.vercel.app)** · [Leia em português](README.pt-BR.md)

Plateia is a ticketing site with a live seat map. It takes on one hard problem: hundreds of people want the same seats in the same second, and no seat may be sold twice.

![The seat map after 300 simulated buyers, beside a table: 17 seats sold twice by the usual code, none by this site.](docs/images/room.png)

Next.js 16, React 19, TypeScript, Tailwind CSS 4, Postgres on Neon, Stripe, Vitest and Playwright. It runs on Vercel, in São Paulo.

## Try it

1. Open the demo and reserve a seat. There is no sign-up, and no payment is real.
2. Under "Open on another device", scan the QR code with your phone. Each browser is a different buyer, and both maps change together.
3. Press "Simulate 300 buyers". Your seat stays yours, and the table compares two versions of the sale.

## The problem

Most code sells a seat in two steps: check that it is free, then write the sale. Two requests can pass the check before either of them writes. Nothing fails, and the seat has two owners.

The simulator also runs that version, with the same buyers, so the mistake shows up as a number.

## How a seat is sold

```mermaid
sequenceDiagram
    participant Ana
    participant Postgres
    participant Bia
    Ana->>Postgres: lock seat B6
    Bia->>Postgres: lock seat B6
    Note over Postgres,Bia: Bia waits inside the database
    Postgres-->>Ana: B6 is free
    Ana->>Postgres: hold B6 and commit
    Postgres-->>Bia: B6 is held by someone else
    Bia->>Postgres: undo everything
```

There are two barriers, both in Postgres:

- **The hold.** Reserving locks the rows of the requested seats with `select … for update`. Buyers of the same seat queue up in the database, and the second one finds it taken. An order holds all of its seats or none of them.
- **The ticket.** The `tickets` table has a unique key on room and seat. If the code is ever wrong, the database refuses the second ticket.

Every operation locks the order first and then its seats in alphabetical order, so two buyers never end up waiting for each other. No server keeps anything in memory that decides a sale, so the result is the same with one server or with many.

## Payments

- Coming back to the site proves nothing. Tickets are issued when the provider confirms the payment, by webhook or because the site asked.
- What happens next depends only on the state of the order. The same confirmation delivered five times issues one ticket per seat.
- No call to the provider happens inside a database transaction.
- After "Pay", the seats stay held for 35 minutes and the payment page closes at 31. If a payment still arrives after a seat was lost, the whole order is refunded.

Stripe (test mode only) and a simulated payment page share one interface. The site uses the simulated page when there is no Stripe key, and that is how the public demo runs today.

## Live map

A trigger announces every change with `pg_notify`, inside the transaction that makes it, so a change that is undone is never announced. Each server keeps one connection listening and passes the news to its screens through Server-Sent Events.

If nothing arrives for 10 seconds, the screen asks for the state every 5 seconds instead, and says so.

## Measured in production

On December 23, 2026, on free plans, with the function and the database in São Paulo:

| What                                                    | Result                                                                                  |
| ------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| From a click on one screen to the change on another one | 95 ms at the median and 141 ms at worst, in 30 changes                                  |
| 300 buyers, in 29 runs of the simulator                 | The usual code sold 4 to 20 seats twice in each run. This site sold none twice          |
| One attempt to buy, with 30 buyers at the same time     | 35 to 43 ms at the median and 78 to 136 ms at the 95th percentile, depending on the run |

## Decisions

| Chosen                          | Instead of                  | The price                                                      |
| ------------------------------- | --------------------------- | -------------------------------------------------------------- |
| The rule in Postgres            | A lock in Redis, or a queue | In a huge rush, the database is the limit                      |
| Server-Sent Events              | WebSockets                  | Only the server can talk, which is all a map needs             |
| SQL written by hand             | An ORM                      | More to write, but every lock is in plain sight                |
| A private room for each visitor | One event for everybody     | Strangers never appear on your map, and cannot spoil it either |
| Rooms that last a day           | Accounts and history        | Tickets are deleted along with the room                        |

## Known limits

- Postgres makes commits that send notices take turns. One theatre does not feel it, but a site that sells thousands of seats per second would need another way to announce changes.
- The demo lives on free plans. Live updates run for up to 4 hours per day, counting all visitors, and after that the map asks every 5 seconds. The database sleeps when nobody is around, so the first visit can take a moment longer.
- The Stripe code is tested against a stand-in and has not processed a payment on Stripe itself yet.

## Run it

With Docker, everything runs on your computer and no account is needed:

```sh
docker compose up
```

Then open http://localhost:3000.

To work on the code, with Node 22 (22.18 or later) and pnpm:

```sh
docker compose up --detach db
cp .env.example .env.local
pnpm install
pnpm db:migrate
pnpm dev
```

## Tests

```sh
pnpm test                               # unit and integration, on a real Postgres
pnpm exec playwright install chromium   # only once
pnpm build && pnpm test:e2e             # in the browser
```

Some of what they prove:

- 200 simultaneous requests for the same seat, 20 times in a row: exactly one wins each time.
- Overlapping orders of 2 to 4 seats: none gets stuck and none is left half done.
- The same payment confirmation five times, one after the other and all at once: one ticket per seat.
- A payment that arrives after one of the seats was taken: full refund and no ticket.
- In the browser: the purchase in both languages and on a phone, two browsers in the same room, the simulator, and a purchase with the keyboard alone, on pages where axe finds no violations.

CI runs all of them on every push to `main` and on every pull request. It also starts the Docker version and looks for secrets in the whole history.

## Where to look

| Path                                                                   | What is there                                  |
| ---------------------------------------------------------------------- | ---------------------------------------------- |
| [`db/migrations`](db/migrations)                                       | Tables, keys and the trigger                   |
| [`lib/orders.ts`](lib/orders.ts), [`lib/checkout.ts`](lib/checkout.ts) | Holding seats and settling payments            |
| [`lib/live`](lib/live), [`lib/screen`](lib/screen)                     | Live updates, on the server and in the browser |
| [`lib/simulation`](lib/simulation)                                     | The 300 buyers                                 |
| [`tests`](tests)                                                       | Unit, integration and browser tests            |
| [`docs/specs`](docs/specs)                                             | The design, in Portuguese                      |

Built by [Marcelo Augusto Fries](https://marceloaugustofries.vercel.app).
