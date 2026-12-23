import Link from "next/link";
import { notFound } from "next/navigation";
import { QrCode } from "@/components/qr-code";
import { EVENT } from "@/lib/event";
import { dictionaryOf, money } from "@/lib/i18n";
import { seatInfo } from "@/lib/seats";
import { currentOrigin } from "@/lib/site";
import { findTicket } from "@/lib/tickets";
import { readVisitor } from "@/lib/visitor";

export default async function TicketPage({ params }: PageProps<"/t/[code]">) {
  const { code } = await params;
  const [{ lang }, ticket, origin] = await Promise.all([
    readVisitor(),
    findTicket(code),
    currentOrigin(),
  ]);
  if (!ticket) notFound();

  const t = dictionaryOf(lang);
  const { row, number } = seatInfo(ticket.seatId);
  const address = `${origin}/t/${code}?lang=${lang}`;
  return (
    <div className="mx-auto max-w-2xl pt-8 sm:pt-16">
      <article className="overflow-hidden bg-ipe text-night sm:flex">
        <div className="flex-1 p-6 sm:p-8">
          <p className="flex items-center gap-2 font-bold">
            <svg aria-hidden viewBox="0 0 24 24" className="size-5">
              <circle cx="12" cy="12" r="11" />
              <path
                d="M7 12.5l3.5 3.5L17 8.5"
                fill="none"
                stroke="#ffc42e"
                strokeWidth="2.6"
              />
            </svg>
            {t.ticket.valid}
          </p>
          <h1 className="mt-5 font-poster text-5xl leading-[0.9] font-black uppercase">
            <span className="sr-only">{t.ticket.title(ticket.seatId)}. </span>
            {EVENT.title}
          </h1>
          <p className="mt-1">{t.event}</p>
          <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-3 [&_dd]:font-poster [&_dd]:text-4xl [&_dd]:leading-none [&_dd]:font-black">
            <div>
              <dt>{t.ticket.row}</dt>
              <dd>{row}</dd>
            </div>
            <div>
              <dt>{t.ticket.seat}</dt>
              <dd>{number}</dd>
            </div>
            <div>
              <dt>{t.ticket.price}</dt>
              <dd>{money(lang, ticket.priceCents, "short")}</dd>
            </div>
          </dl>
        </div>
        <div className="relative border-dashed border-night/50 p-6 max-sm:border-t-2 sm:w-60 sm:border-l-2">
          {/* The two bites on the line where the ticket would be torn. */}
          <span className="absolute -top-3 -left-3 size-6 rounded-full bg-night" />
          <span className="absolute size-6 rounded-full bg-night max-sm:-top-3 max-sm:-right-3 sm:-bottom-3 sm:-left-3" />
          <QrCode
            text={address}
            label={t.ticket.code}
            className="mx-auto w-full max-w-52"
          />
          <p className="mt-3 text-center">
            <span className="sr-only">{t.ticket.number}: </span>
            <span className="font-bold tabular-nums">{ticket.code}</span>
          </p>
        </div>
      </article>
      <p className="mt-6 text-haze">{t.ticket.text}</p>
      <p className="mt-4">
        <Link
          href={`/s/${ticket.roomId}`}
          className="inline-block underline underline-offset-4 hover:text-ipe"
        >
          {t.payment.room}
        </Link>
      </p>
    </div>
  );
}
