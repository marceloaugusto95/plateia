import type { ErrorDetails } from "@/lib/errors";
import type { Lang } from "@/lib/lang";
import type { ProblemCode } from "@/lib/screen/api";
import type { LiveStatus } from "@/lib/screen/live";
import type { Look } from "@/lib/screen/room";
import type { Zone } from "@/lib/seats";

const en = {
  site: {
    title: "Plateia: no seat is sold twice",
    description:
      "A ticketing demo with a live seat map. Reserve a seat, pay in test mode and send 300 simulated buyers after the same seats.",
  },
  header: {
    language: "Language",
    code: "Code on GitHub",
  },
  footer: {
    by: "Built by",
    fiction: "The event and the theatre are fictional, and no payment is real.",
  },
  event: "Teatro Plateia, fictional event",
  home: {
    title: ["300 people want the same seat.", "Only one gets it."],
    lead: "Open a room, reserve a seat and watch the map change on a second screen. Then send 300 simulated buyers at once and see that no seat is sold twice.",
    enter: "Enter the demo",
    note: "No sign-up, and no payment is real.",
    points: [
      {
        title: "The database decides",
        text: "Buyers of the same seat wait in line inside Postgres, and each seat accepts a single ticket. It works the same with one server or with twenty.",
      },
      {
        title: "Only the provider confirms a payment",
        text: "Coming back to the site proves nothing. Tickets are issued when the payment provider says so, and saying it five times changes nothing.",
      },
      {
        title: "Every screen keeps up",
        text: "A seat that changes hands shows up on every open screen in about a second.",
      },
    ],
  },
  room: {
    map: "Seat map",
    stage: "Stage",
    row: (row: string) => `Row ${row}`,
    seat: (row: string, number: number, rest: string) =>
      `Row ${row}, seat ${number}, ${rest}`,
    zones: { premium: "Premium", standard: "Standard" } satisfies Record<
      Zone,
      string
    >,
    looks: {
      free: "free",
      mine: "yours",
      held: "reserved",
      sold: "sold",
    } satisfies Record<Look, string>,
    connection: {
      connecting: "Connecting",
      live: "Live",
      polling: "Updates every 5 seconds",
      paused: "Paused: touch to resume",
      gone: "Closed",
    } satisfies Record<LiveStatus, string>,
    closesIn: (hours: number) =>
      `This room closes in ${hours} h, with everything in it.`,
    open: "New room",
    opening: "Opening…",
  },
  order: {
    title: "Your order",
    empty: "Choose up to 4 seats on the map.",
    limit: "An order has at most 4 seats.",
    lost: (seats: string, count: number) =>
      `${seats} ${count === 1 ? "was" : "were"} just taken by someone else.`,
    taken: (seat: string) => `${seat} is already taken.`,
    reserve: "Reserve",
    reserving: "Reserving…",
    heldFor: "Held for you for",
    payWithin: "Time left to pay",
    pay: (amount: string) => `Pay ${amount}`,
    payAgain: "Back to the payment page",
    paying: "Opening the payment page…",
    giveUp: "Give up",
    givingUp: "Giving up…",
    confirming: "Confirming the payment…",
    confirmingSlowly:
      "This is taking longer than usual. The answer will show up here by itself.",
    simulated: "The payment is simulated: no card is asked for.",
    stripe:
      "The payment page is Stripe in test mode. Any name, future date and code will do with this card:",
    paid: "Payment confirmed. Your tickets are ready.",
    expired: "Time ran out, and the seats are free again.",
    cancelled: "You gave up this order, and the seats are free again.",
    refundPending:
      "The payment arrived after this reservation had ended. The refund is under way.",
    refunded:
      "The payment arrived after this reservation had ended, so the full amount was returned.",
  },
  tickets: {
    title: "Your tickets",
    open: (seat: string) => `Ticket for ${seat}`,
  },
  simulator: {
    title: "300 buyers at once",
    text: "The same 300 buyers go through two versions of the sale. One checks that the seat is free and then writes. The other is the one this site uses.",
    tip: "Reserve a seat first and see that it stays yours. Simulated buyers skip the payment page.",
    guest: "Only the browser that opened this room can run it.",
    run: "Simulate 300 buyers",
    running: "Selling… watch the map",
    release: "Release simulated seats",
    releasing: "Releasing…",
    caption: "Last run, counted from the database records",
    naive: "Check, then write",
    protected: "Rule in the database",
    attempts: "Attempts",
    tickets: "Tickets issued",
    refused: "Refused",
    doubleSold: "Seats sold twice",
    p50: "Time (p50)",
    p95: "Time (p95)",
    cost: "With the rule, buyers of the same seat wait for their turn, so an attempt can take longer.",
  },
  share: {
    title: "Open on another device",
    text: "Each browser is a different buyer. Reserve on one and watch the other.",
    link: "Link to this room",
    code: "QR code with the link to this room",
  },
  copy: {
    link: "Copy link",
    card: "Copy card number",
    done: "Copied",
    failed: "Could not copy",
  },
  gone: {
    title: "This room is closed",
    text: "Rooms last 24 hours. Open a new one to try the demo.",
  },
  missing: {
    title: "There is nothing here",
    text: "This address does not exist, or it was part of a room that has already closed.",
  },
  failure: {
    title: "The box office did not answer",
    text: "This is usually over in a few seconds.",
    retry: "Try again",
  },
  payment: {
    title: "Simulated payment",
    text: "This page stands in for the payment provider. No card is asked for and nothing is charged.",
    seats: "Seats",
    total: "Total",
    pay: (amount: string) => `Pay ${amount}`,
    paying: "Paying…",
    back: "Go back without paying",
    closedTitle: "This payment page is closed",
    closedText: "The order was paid, given up or ran out of time.",
    room: "Back to the room",
  },
  ticket: {
    title: (seat: string) => `Ticket for seat ${seat}`,
    valid: "Valid ticket",
    row: "Row",
    seat: "Seat",
    price: "Price",
    number: "Code",
    code: "QR code with the address of this ticket",
    text: "The QR code opens this page, which only exists for tickets that were paid.",
  },
  errors: {
    invalid_request: "This choice is not valid. Choose from 1 to 4 seats.",
    cookie_required:
      "This site needs a cookie to know which seats are yours. Allow cookies and reload the page.",
    wrong_origin:
      "This request did not come from this site. Reload the page and try again.",
    room_not_found: "This room is closed. Open a new one.",
    rooms_full: "The demo is full right now. Try again in a few minutes.",
    sales_closed: "Sales have ended in this room. Open a new one to continue.",
    open_order:
      "Pay for this reservation or give it up before choosing other seats.",
    seats_taken: "Someone else got there first, so nothing was reserved.",
    order_not_found: "This order no longer exists. Reload the page.",
    order_closed: "This order is already closed.",
    not_creator: "Only the browser that opened this room can do this.",
    simulation_running: "A simulation is already running in this room.",
    simulation_cooldown: "Wait a moment before running it again.",
    rate_limited:
      "Too many rooms were opened from your network. Try again in 10 minutes.",
    unavailable: "The box office did not answer. Try again.",
  } satisfies Record<ProblemCode, string>,
  seatsTaken: (seats: string, count: number) =>
    `${seats} ${count === 1 ? "was" : "were"} just taken by someone else, so nothing was reserved.`,
  cooldown: (seconds: number) =>
    `Wait ${seconds} seconds before running it again.`,
};

export type Dictionary = typeof en;

const pt: Dictionary = {
  site: {
    title: "Plateia: nenhum assento é vendido duas vezes",
    description:
      "Demonstração de bilheteria com mapa de assentos ao vivo. Reserve um lugar, pague em modo de teste e coloque 300 compradores simulados atrás dos mesmos assentos.",
  },
  header: {
    language: "Idioma",
    code: "Código no GitHub",
  },
  footer: {
    by: "Feito por",
    fiction: "O evento e o teatro são fictícios, e nenhum pagamento é real.",
  },
  event: "Teatro Plateia, evento fictício",
  home: {
    title: ["300 pessoas querem o mesmo assento.", "Só uma fica com ele."],
    lead: "Abra uma sala, reserve um assento e veja o mapa mudar em outra tela. Depois solte 300 compradores simulados de uma vez e confira que nenhum assento é vendido duas vezes.",
    enter: "Entrar na demonstração",
    note: "Sem cadastro, e nenhum pagamento é real.",
    points: [
      {
        title: "Quem decide é o banco de dados",
        text: "Quem disputa o mesmo assento espera a vez dentro do Postgres, e cada assento só aceita um ingresso. Funciona igual com um servidor ou com vinte.",
      },
      {
        title: "Só o provedor confirma um pagamento",
        text: "Voltar para o site não prova nada. O ingresso sai quando o provedor de pagamento avisa, e avisar cinco vezes não muda o resultado.",
      },
      {
        title: "Todas as telas acompanham",
        text: "Um assento que muda de dono aparece em todas as telas abertas em cerca de um segundo.",
      },
    ],
  },
  room: {
    map: "Mapa de assentos",
    stage: "Palco",
    row: (row) => `Fila ${row}`,
    seat: (row, number, rest) => `Fila ${row}, assento ${number}, ${rest}`,
    zones: { premium: "Premium", standard: "Padrão" },
    looks: {
      free: "livre",
      mine: "seu",
      held: "reservado",
      sold: "vendido",
    },
    connection: {
      connecting: "Conectando",
      live: "Ao vivo",
      polling: "Atualiza a cada 5 segundos",
      paused: "Em pausa: toque para retomar",
      gone: "Encerrada",
    },
    closesIn: (hours) =>
      `Esta sala fecha em ${hours} h, com tudo o que há nela.`,
    open: "Nova sala",
    opening: "Abrindo…",
  },
  order: {
    title: "Seu pedido",
    empty: "Escolha até 4 assentos no mapa.",
    limit: "Um pedido tem no máximo 4 assentos.",
    lost: (seats, count) =>
      count === 1
        ? `${seats} acabou de ser reservado por outra pessoa.`
        : `${seats} acabaram de ser reservados por outra pessoa.`,
    taken: (seat) => `${seat} já está ocupado.`,
    reserve: "Reservar",
    reserving: "Reservando…",
    heldFor: "Reservado para você por",
    payWithin: "Tempo para pagar",
    pay: (amount) => `Pagar ${amount}`,
    payAgain: "Voltar para o pagamento",
    paying: "Abrindo a página de pagamento…",
    giveUp: "Desistir",
    givingUp: "Desistindo…",
    confirming: "Confirmando o pagamento…",
    confirmingSlowly:
      "Está demorando mais do que o normal. A resposta vai aparecer aqui sozinha.",
    simulated: "O pagamento é simulado: nenhum cartão é pedido.",
    stripe:
      "A página de pagamento é o Stripe em modo de teste. Com este cartão, serve qualquer nome, código e data futura:",
    paid: "Pagamento confirmado. Seus ingressos estão prontos.",
    expired: "O tempo acabou e os assentos ficaram livres de novo.",
    cancelled: "Você desistiu do pedido e os assentos ficaram livres de novo.",
    refundPending:
      "O pagamento chegou depois que esta reserva terminou. A devolução está em andamento.",
    refunded:
      "O pagamento chegou depois que esta reserva terminou, então o valor inteiro foi devolvido.",
  },
  tickets: {
    title: "Seus ingressos",
    open: (seat) => `Ingresso do ${seat}`,
  },
  simulator: {
    title: "300 compradores de uma vez",
    text: "Os mesmos 300 compradores passam por duas versões da venda. Uma confere se o assento está livre e depois grava. A outra é a que este site usa.",
    tip: "Reserve um assento antes e veja que ele continua seu. Os compradores simulados não passam pela página de pagamento.",
    guest: "Só o navegador que abriu esta sala pode usar o simulador.",
    run: "Simular 300 compradores",
    running: "Vendendo… veja o mapa",
    release: "Liberar assentos simulados",
    releasing: "Liberando…",
    caption: "Última execução, contada nos registros do banco",
    naive: "Confere e depois grava",
    protected: "Regra no banco",
    attempts: "Tentativas",
    tickets: "Ingressos emitidos",
    refused: "Recusadas",
    doubleSold: "Assentos vendidos em dobro",
    p50: "Tempo (p50)",
    p95: "Tempo (p95)",
    cost: "Com a regra, quem disputa o mesmo assento espera a vez, então cada tentativa pode demorar mais.",
  },
  share: {
    title: "Abrir em outro aparelho",
    text: "Cada navegador é um comprador diferente. Reserve em um e acompanhe no outro.",
    link: "Link desta sala",
    code: "QR code com o link desta sala",
  },
  copy: {
    link: "Copiar link",
    card: "Copiar número do cartão",
    done: "Copiado",
    failed: "Não deu para copiar",
  },
  gone: {
    title: "Esta sala já fechou",
    text: "As salas duram 24 horas. Abra uma nova para usar a demonstração.",
  },
  missing: {
    title: "Não há nada aqui",
    text: "Este endereço não existe ou fazia parte de uma sala que já fechou.",
  },
  failure: {
    title: "A bilheteria não respondeu",
    text: "Isso costuma passar em poucos segundos.",
    retry: "Tentar de novo",
  },
  payment: {
    title: "Pagamento simulado",
    text: "Esta página faz o papel do provedor de pagamento. Nenhum cartão é pedido e nada é cobrado.",
    seats: "Assentos",
    total: "Valor",
    pay: (amount) => `Pagar ${amount}`,
    paying: "Pagando…",
    back: "Voltar sem pagar",
    closedTitle: "Esta página de pagamento foi encerrada",
    closedText: "O pedido foi pago, cancelado ou passou do tempo.",
    room: "Voltar para a sala",
  },
  ticket: {
    title: (seat) => `Ingresso do assento ${seat}`,
    valid: "Ingresso válido",
    row: "Fila",
    seat: "Assento",
    price: "Preço",
    number: "Código",
    code: "QR code com o endereço deste ingresso",
    text: "O QR code abre esta página, que só existe para ingressos pagos.",
  },
  errors: {
    invalid_request: "Essa escolha não é válida. Escolha de 1 a 4 assentos.",
    cookie_required:
      "O site precisa de um cookie para saber quais assentos são seus. Permita os cookies e recarregue a página.",
    wrong_origin:
      "Este pedido não partiu deste site. Recarregue a página e tente de novo.",
    room_not_found: "Esta sala já fechou. Abra uma nova.",
    rooms_full: "A demonstração está cheia. Tente de novo em alguns minutos.",
    sales_closed: "As vendas desta sala terminaram. Abra uma nova para seguir.",
    open_order: "Pague esta reserva ou desista dela antes de escolher outros.",
    seats_taken: "Outra pessoa chegou antes, então nada foi reservado.",
    order_not_found: "Este pedido não existe mais. Recarregue a página.",
    order_closed: "Este pedido já foi encerrado.",
    not_creator: "Só o navegador que abriu esta sala pode fazer isso.",
    simulation_running: "Já existe uma simulação em andamento nesta sala.",
    simulation_cooldown: "Espere um pouco antes de simular de novo.",
    rate_limited:
      "Muitas salas foram abertas pela sua rede. Tente de novo em 10 minutos.",
    unavailable: "A bilheteria não respondeu. Tente de novo.",
  },
  seatsTaken: (seats, count) =>
    count === 1
      ? `${seats} acabou de ser reservado por outra pessoa, então nada foi reservado.`
      : `${seats} acabaram de ser reservados por outra pessoa, então nada foi reservado.`,
  cooldown: (seconds) => `Espere ${seconds} segundos antes de simular de novo.`,
};

const DICTIONARIES: Record<Lang, Dictionary> = { en, pt };

/** What the browser and Intl call each language. */
export const LOCALES: Record<Lang, string> = { en: "en", pt: "pt-BR" };

export function dictionaryOf(lang: Lang): Dictionary {
  return DICTIONARIES[lang];
}

export function money(
  lang: Lang,
  cents: number,
  size: "full" | "short" = "full",
): string {
  return new Intl.NumberFormat(LOCALES[lang], {
    style: "currency",
    currency: "BRL",
    trailingZeroDisplay: size === "short" ? "stripIfInteger" : "auto",
  }).format(cents / 100);
}

export function seatList(lang: Lang, seatIds: readonly string[]): string {
  return new Intl.ListFormat(LOCALES[lang]).format(seatIds);
}

export function describeProblem(
  lang: Lang,
  { code, details }: { code: ProblemCode; details: ErrorDetails },
): string {
  const t = dictionaryOf(lang);
  const { seatIds, retryAfterSeconds } = details;
  if (code === "seats_taken" && seatIds?.length) {
    return t.seatsTaken(seatList(lang, seatIds), seatIds.length);
  }
  if (code === "simulation_cooldown" && retryAfterSeconds) {
    return t.cooldown(retryAfterSeconds);
  }
  return t.errors[code] ?? t.errors.unavailable;
}
